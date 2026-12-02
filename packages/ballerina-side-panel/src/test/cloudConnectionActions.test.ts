/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

// L1: the cloud connection actions of the Connections category name the cloud as the person knows it.

import { cloudName } from "@wso2/ballerina-core/lib/rpc-types/platform-ext/interfaces";
import { CATEGORY_CONFIGS } from "../components/NodeList/categoryConfig";

describe("cloud connection actions", () => {
    const tooltips = (platform?: string) =>
        CATEGORY_CONFIGS["Connections"].actions
            .filter((action) => action.handlerKey === "onLinkDevantProject" || action.handlerKey === "onRefreshDevantConnections")
            .map((action) => (typeof action.tooltip === "function" ? action.tooltip(cloudName(platform)) : action.tooltip));

    // [platform WSO2 Integrator reports, expected tooltips]
    const cases: Array<[string | undefined, string[]]> = [
        [undefined, ["Use Choreo Cloud Connections", "Refresh Choreo Cloud Connections"]],
        ["choreo-cloud", ["Use Choreo Cloud Connections", "Refresh Choreo Cloud Connections"]],
        ["devant", ["Use WSO2 Cloud Connections", "Refresh WSO2 Cloud Connections"]],
    ];

    it.each(cases)("on platform %s", (platform, expected) => {
        expect(tooltips(platform)).toEqual(expected);
    });
});
