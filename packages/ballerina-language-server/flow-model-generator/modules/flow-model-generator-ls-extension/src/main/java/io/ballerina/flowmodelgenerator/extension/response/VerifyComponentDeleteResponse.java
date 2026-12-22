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

package io.ballerina.flowmodelgenerator.extension.response;

import io.ballerina.tools.text.LineRange;

import java.util.List;

/**
 * Represents the response for the verifyComponentDelete API: where the component is still referenced, so that a delete
 * can warn before it breaks those references.
 *
 * @since 2.0.0
 */
public class VerifyComponentDeleteResponse extends AbstractFlowModelResponse {

    private boolean canDelete;
    private List<LineRange> usages;

    public boolean canDelete() {
        return canDelete;
    }

    public List<LineRange> usages() {
        return usages;
    }

    public void setUsages(List<LineRange> usages) {
        this.usages = usages;
        this.canDelete = usages.isEmpty();
    }
}
