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
import org.testng.Assert;
import org.testng.annotations.Test;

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

    @Test
    public void testUncachedVersionFallsBackToLocalVersion() {
        String cachedVersion = PackageUtil.cachedVersion(ORG, PACKAGE_NAME);
        Assert.assertNotNull(cachedVersion, String.format("'%s/%s' is not provisioned in the offline test cache.",
                ORG, PACKAGE_NAME));
        Assert.assertNotEquals(cachedVersion, UNCACHED_VERSION);

        FunctionData functionData = connectorInit(ORG, PACKAGE_NAME, UNCACHED_VERSION);

        Assert.assertEquals(functionData.version(), cachedVersion,
                "The generated connector must carry the version that was actually resolved.");
    }

    @Test(expectedExceptions = IllegalStateException.class)
    public void testPackageWithNoLocalVersionStillFails() {
        connectorInit(ORG, "nosuchpackage", "1.0.0");
    }

    private static FunctionData connectorInit(String org, String packageName, String version) {
        return new FunctionDataBuilder()
                .parentSymbolType("Client")
                .name("init")
                .moduleInfo(new ModuleInfo(org, packageName, packageName, version))
                .functionResultKind(FunctionData.Kind.CONNECTOR)
                .build();
    }
}
