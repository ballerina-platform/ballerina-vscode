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

package io.ballerina.servicemodelgenerator.extension.builder.service.agent;

import io.ballerina.projects.Document;
import io.ballerina.projects.Module;
import io.ballerina.projects.directory.SingleFileProject;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.context.AddServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;
import org.eclipse.lsp4j.TextEdit;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

/**
 * Covers {@link AutomationChannel}.
 *
 * @since 1.9.0
 */
public class AutomationChannelTest {

    private static final Map<String, String> FORM = Map.of("agentName", "newsAgent", "agentOrg", "ballerina");

    private final AutomationChannel channel = new AutomationChannel();

    private static AddServiceInitModelContext contextFor(String source) throws IOException {
        Path file = Files.createTempDirectory("automation").resolve("main.bal");
        Files.writeString(file, source);
        SingleFileProject project = SingleFileProject.load(file);
        Module module = project.currentPackage().getDefaultModule();
        Document document = module.document(module.documentIds().iterator().next());
        return new AddServiceInitModelContext(null, null, project, null, file.toString(), document);
    }

    private String generated(String source) throws IOException {
        AddServiceInitModelContext context = contextFor(source);
        List<TextEdit> edits = channel.ownEdits(context, FORM, AgentRunShape.UNKNOWN).orElseThrow()
                .values().iterator().next();
        StringBuilder text = new StringBuilder();
        edits.forEach(edit -> text.append(edit.getNewText()));
        return text.toString();
    }

    @Test
    public void testAddsAMainThatRunsTheAgentWhenThereIsNone() throws IOException {
        String text = generated("import ballerina/ai;\n");
        Assert.assertTrue(text.contains("import ballerina/log;"), text);
        Assert.assertTrue(text.contains("public function main() returns error? {"), text);
        Assert.assertTrue(text.contains("string answer = check newsAgent.run(string `Do the task and report "
                + "the result.`);"), text);
        Assert.assertTrue(text.contains("log:printInfo(\"Agent answer\", answer = answer);"), text);
    }

    @Test
    public void testTheFormAsksOnlyForInstructionsAndUsesThem() throws IOException {
        ServiceInitModel form = channel.initModel(new GetServiceInitModelContext("ballerina", "automation",
                "automation", "", null, null, null, false, "newsAgent", "ballerina")).orElseThrow();
        Assert.assertEquals(form.getProperties().keySet(), java.util.Set.of(AgentTriggerChannel.INSTRUCTIONS));
        AddServiceInitModelContext context = contextFor("import ballerina/ai;\n");
        String text = channel.ownEdits(context, Map.of("agentName", "newsAgent", AgentTriggerChannel.INSTRUCTIONS,
                "Summarize today's leads."), AgentRunShape.UNKNOWN).orElseThrow().values().iterator().next()
                .stream().map(TextEdit::getNewText).reduce("", String::concat);
        Assert.assertTrue(text.contains("newsAgent.run(string `Summarize today's leads.`)"), text);
        Assert.assertFalse(AgentTriggerChannels.isPackageless("ballerina", "task"));
        Assert.assertTrue(AgentTriggerChannels.isPackageless("ballerina", "automation"));
    }

    @Test
    public void testFillsAnEmptyMain() throws IOException {
        String text = generated("import ballerina/log;\n\npublic function main() returns error? {\n}\n");
        Assert.assertFalse(text.contains("import ballerina/log;"), text);
        Assert.assertFalse(text.contains("public function main()"), text);
        Assert.assertTrue(text.contains("check newsAgent.run("), text);
    }

    @Test
    public void testRefusesAMainThatAlreadyHasCode() {
        Assert.assertThrows(GenerationRefusedException.class,
                () -> generated("public function main() returns error? {\n    int x = 1;\n}\n"));
    }

    @Test
    public void testLetsAnEmptyMainReturnAnError() throws IOException {
        String text = generated("public function main() {\n}\n");
        Assert.assertTrue(text.contains(" returns error?"), text);
        Assert.assertTrue(text.contains("check newsAgent.run("), text);
    }
}
