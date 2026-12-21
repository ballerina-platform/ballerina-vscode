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
import io.ballerina.modelgenerator.commons.AbstractLSTest;
import org.testng.annotations.Test;

import java.nio.file.Path;
import java.util.Map;
import java.util.stream.StreamSupport;

/**
 * A form's save, read from the text edits it returns, for the forms that make their values configurables.
 */
public abstract class AbstractConfigurablesTest extends AbstractLSTest {

    @Override
    @Test(enabled = false)
    public void test(Path config) {
        // Each case has its own test.
    }

    @Override
    protected Object[] getConfigsList() {
        return new Object[0][];
    }

    @Override
    protected String getApiName() {
        return "getSourceCode";
    }

    /**
     * The new text of every edit to the files whose path ends with the given name.
     */
    protected static String newText(JsonObject textEdits, String fileName) {
        StringBuilder text = new StringBuilder();
        textEdits.entrySet().stream()
                .filter(entry -> entry.getKey().endsWith(fileName))
                .map(Map.Entry::getValue)
                .map(JsonElement::getAsJsonArray)
                .flatMap(edits -> StreamSupport.stream(edits.spliterator(), false))
                .forEach(edit -> text.append(edit.getAsJsonObject().get("newText").getAsString()));
        return text.toString();
    }
}
