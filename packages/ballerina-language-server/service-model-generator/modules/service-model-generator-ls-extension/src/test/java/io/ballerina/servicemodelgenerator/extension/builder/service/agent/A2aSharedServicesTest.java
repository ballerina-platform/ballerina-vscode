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
 *  KIND, either express or implied. See the License for the
 *  specific language governing permissions and limitations
 *  under the License.
 */

package io.ballerina.servicemodelgenerator.extension.builder.service.agent;

import io.ballerina.compiler.syntax.tree.ModuleMemberDeclarationNode;
import io.ballerina.compiler.syntax.tree.ServiceDeclarationNode;
import io.ballerina.projects.Document;
import io.ballerina.projects.Module;
import io.ballerina.projects.directory.SingleFileProject;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

/**
 * Covers {@link A2aSharedServices}.
 *
 * @since 1.9.0
 */
public class A2aSharedServicesTest {

    private static final String SOURCE = """
            import ballerina/a2a;
            import ballerina/http;

            final http:Listener shared = check new (9090);
            listener a2a:RestListener restListener = new (shared);
            listener a2a:JsonRpcListener rpcListener = new (shared, publicUrl = "https://agents.example.com");
            listener a2a:RestListener ownListener = new (9091);

            service /rpc on rpcListener {
            }

            service /rest on restListener {
            }

            service on ownListener {
            }
            """;

    private static final class Loaded {
        private final io.ballerina.projects.Project project;
        private final List<ServiceDeclarationNode> services = new ArrayList<>();

        private Loaded() throws IOException {
            Path file = Files.createTempDirectory("a2a-shared").resolve("main.bal");
            Files.writeString(file, SOURCE);
            project = SingleFileProject.load(file);
            Module module = project.currentPackage().getDefaultModule();
            Document document = module.document(module.documentIds().iterator().next());
            for (ModuleMemberDeclarationNode member : ((io.ballerina.compiler.syntax.tree.ModulePartNode)
                    document.syntaxTree().rootNode()).members()) {
                if (member instanceof ServiceDeclarationNode service) {
                    services.add(service);
                }
            }
        }
    }

    @Test
    public void testServicesOnTheSameHttpListenerSeeEachOther() throws IOException {
        Loaded loaded = new Loaded();
        ServiceDeclarationNode rpc = loaded.services.get(0);
        ServiceDeclarationNode rest = loaded.services.get(1);
        List<String> fromRpc = A2aSharedServices.of(rpc, loaded.project);
        List<String> fromRest = A2aSharedServices.of(rest, loaded.project);
        Assert.assertEquals(fromRpc.size(), 1, fromRpc.toString());
        Assert.assertEquals(fromRest.size(), 1, fromRest.toString());
        Assert.assertTrue(fromRpc.getFirst().startsWith("main.bal|"), fromRpc.getFirst());
        Assert.assertEquals(fromRpc.getFirst().split("\\|")[1],
                String.valueOf(rest.lineRange().startLine().line()));
        Assert.assertEquals(fromRest.getFirst().split("\\|")[1],
                String.valueOf(rpc.lineRange().startLine().line()));
    }

    @Test
    public void testAServiceOnItsOwnPortSharesNothing() throws IOException {
        Loaded loaded = new Loaded();
        Assert.assertTrue(A2aSharedServices.of(loaded.services.get(2), loaded.project).isEmpty());
    }

    @Test
    public void testWithoutAProjectThereIsNothingToShare() throws IOException {
        Loaded loaded = new Loaded();
        Assert.assertTrue(A2aSharedServices.of(loaded.services.get(0), null).isEmpty());
    }
}
