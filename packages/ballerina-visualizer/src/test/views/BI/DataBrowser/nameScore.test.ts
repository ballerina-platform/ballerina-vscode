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

jest.mock("@wso2/ballerina-rpc-client", () => ({}));
jest.mock("../../../../utils/bi", () => ({}));
jest.mock("react-markdown", () => (): null => null);
jest.mock("@wso2/ui-toolkit", () => ({ ThemeColors: {} }));
jest.mock("../../../../views/BI/HelperPaneNew/utils/iconUtils", () => ({}));
jest.mock("@wso2/ballerina-side-panel", () => ({}));

import { nameScore } from "../../../../views/BI/DataBrowser/FunctionsSection";

describe("nameScore", () => {
    it.each([
        ["now", "now", 4],
        ["nowUtc", "now", 3],
        ["utcNow", "now", 2],
        ["getAPIKey", "api", 2],
        ["getAPIKey", "key", 2],
        ["parseHTTPHeader", "header", 2],
        ["parseHTTPHeader", "http", 2],
        ["get_value", "value", 2],
        ["sha256Hash", "hash", 2],
        ["knowNow", "now", 2],
        ["KNOWledge", "now", 0],
        ["getAPIKey", "pik", 0],
        ["parseHTTPHeader", "ttp", 0],
        ["knowledge", "now", 0],
        ["trim", "now", 0],
    ])("%s for %s scores %d", (name, query, score) => {
        expect(nameScore(name, query)).toBe(score);
    });
});
