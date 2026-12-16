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

import io.ballerina.modelgenerator.commons.FunctionData;
import io.ballerina.modelgenerator.commons.FunctionDataBuilder;
import io.ballerina.modelgenerator.commons.ModuleInfo;
import io.ballerina.modelgenerator.commons.PackageUtil;
import org.ballerinalang.langserver.LSClientLogger;
import org.ballerinalang.langserver.commons.LanguageServerContext;
import org.ballerinalang.langserver.contexts.LanguageServerContextImpl;
import org.eclipse.lsp4j.MessageParams;
import org.eclipse.lsp4j.MessageType;
import org.eclipse.lsp4j.services.LanguageClient;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;

/**
 * Verifies that {@link FunctionDataBuilder} falls back to the locally cached version of a package when the
 * requested version is not cached and cannot be pulled (wso2/product-integrator#1762).
 * <p>
 * Tests run with {@code ls.test.offline}, so Central is never contacted and an uncached version is exactly the
 * offline case the issue reports.
 *
 * @since 1.0.0
 */
public class FunctionDataBuilderLocalVersionFallbackTest {

    private static final String ORG = "ballerinax";
    private static final String PACKAGE_NAME = "redis";
    private static final String UNCACHED_VERSION = "3.2.2";
    // A package below 1.0.0, where only the same minor is compatible
    private static final String INITIAL_PACKAGE_NAME = "edifact.d03a.supplychain";
    private static final String INITIAL_CACHED_VERSION = "0.9.0";

    @Test
    public void testUncachedVersionFallsBackToLocalVersion() {
        String cachedVersion = PackageUtil.cachedVersion(ORG, PACKAGE_NAME);
        Assert.assertNotNull(cachedVersion, String.format("'%s/%s' is not provisioned in the offline test cache.",
                ORG, PACKAGE_NAME));
        Assert.assertNotEquals(cachedVersion, UNCACHED_VERSION);

        List<MessageParams> messages = new ArrayList<>();
        FunctionData functionData = connectorInit(ORG, PACKAGE_NAME, UNCACHED_VERSION, messages);

        Assert.assertEquals(functionData.version(), cachedVersion,
                "The generated connector must carry the version that was actually resolved.");
        MessageParams last = messages.getLast();
        Assert.assertEquals(last.getType(), MessageType.Warning);
        Assert.assertEquals(last.getMessage(), String.format("Failed to pull the module: %s/%s:%s. Using the locally "
                + "available version %s instead.", ORG, PACKAGE_NAME, UNCACHED_VERSION, cachedVersion));
        Assert.assertTrue(messages.stream().noneMatch(message -> message.getType() == MessageType.Error),
                "A pull that falls back to a local version must not also be reported as an error: " + messages);
    }

    @Test
    public void testCachedVersionOfAnotherMajorIsNotUsed() {
        List<MessageParams> messages = new ArrayList<>();

        Assert.assertThrows(IllegalStateException.class,
                () -> connectorInit(ORG, PACKAGE_NAME, "4.0.0", messages));
        MessageParams last = messages.getLast();
        Assert.assertEquals(last.getType(), MessageType.Error);
        Assert.assertEquals(last.getMessage(), "Failed to pull the module: ballerinax/redis:4.0.0");
    }

    @Test
    public void testInitialVersionFallsBackWithinTheSameMinor() {
        List<MessageParams> messages = new ArrayList<>();
        FunctionData functionData = function(INITIAL_PACKAGE_NAME, "0.9.5", messages);

        Assert.assertEquals(functionData.version(), INITIAL_CACHED_VERSION);
        Assert.assertEquals(messages.getLast().getType(), MessageType.Warning);
    }

    @Test
    public void testInitialVersionOfAnotherMinorIsNotUsed() {
        List<MessageParams> messages = new ArrayList<>();

        Assert.assertThrows(IllegalStateException.class, () -> function(INITIAL_PACKAGE_NAME, "0.10.0", messages));
        MessageParams last = messages.getLast();
        Assert.assertEquals(last.getType(), MessageType.Error);
        Assert.assertEquals(last.getMessage(), "Failed to pull the module: ballerinax/" + INITIAL_PACKAGE_NAME
                + ":0.10.0");
    }

    @Test
    public void testPackageWithNoLocalVersionStillFails() {
        List<MessageParams> messages = new ArrayList<>();

        Assert.assertThrows(IllegalStateException.class,
                () -> connectorInit(ORG, "nosuchpackage", "1.0.0", messages));
        MessageParams last = messages.getLast();
        Assert.assertEquals(last.getType(), MessageType.Error);
        Assert.assertEquals(last.getMessage(), "Failed to pull the module: ballerinax/nosuchpackage:1.0.0");
    }

    private static FunctionData connectorInit(String org, String packageName, String version,
                                              List<MessageParams> messages) {
        return new FunctionDataBuilder()
                .parentSymbolType("Client")
                .name("init")
                .moduleInfo(new ModuleInfo(org, packageName, packageName, version))
                .functionResultKind(FunctionData.Kind.CONNECTOR)
                .lsClientLogger(recordingLogger(messages))
                .build();
    }

    private static FunctionData function(String packageName, String version, List<MessageParams> messages) {
        return new FunctionDataBuilder()
                .name("fromEdiString")
                .moduleInfo(new ModuleInfo(ORG, packageName, packageName, version))
                .lsClientLogger(recordingLogger(messages))
                .build();
    }

    private static LSClientLogger recordingLogger(List<MessageParams> messages) {
        LanguageServerContext context = new LanguageServerContextImpl();
        LanguageClient client = (LanguageClient) Proxy.newProxyInstance(LanguageClient.class.getClassLoader(),
                new Class<?>[]{LanguageClient.class}, (proxy, method, args) -> {
                    if (method.getName().equals("showMessage")) {
                        messages.add((MessageParams) args[0]);
                    }
                    return null;
                });
        LSClientLogger logger = LSClientLogger.getInstance(context);
        logger.initialize(client, context);
        return logger;
    }
}
