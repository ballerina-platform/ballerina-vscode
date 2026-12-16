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

import { Property } from "../features/config-generator/model";
import { findPackageConfigSchema } from "../features/config-generator/packageSchema";

const pkg = (configurable: string, required = false): Property => ({
    type: "object",
    properties: { [configurable]: { type: "string" } },
    ...(required ? { required: [configurable] } : {}),
});

const org = (packages: Record<string, Property>): Property => ({ type: "object", properties: packages });

// The shape the language server sends for package zzz/hello depending on aaa/hello (issue #589):
// configurables of dependencies sit beside the package's own, and the dependency's org comes first.
const SAME_NAME_DEPENDENCY: Record<string, Property> = {
    aaa: org({ hello: pkg("depHost") }),
    zzz: org({ hello: pkg("appPort", true) }),
};

// A dependency with another name, under an org listed before the package's own.
const OTHER_NAME_DEPENDENCY: Record<string, Property> = {
    ballerinax: org({ mysql: pkg("dbHost") }),
    myorg: org({ app: pkg("appPort", true) }),
};

const SCHEMAS = { SAME_NAME_DEPENDENCY, OTHER_NAME_DEPENDENCY };

describe("findPackageConfigSchema", () => {
    describe.each(Object.entries(SCHEMAS))("%s", (_, schema) => {
        const packages = Object.entries(schema).flatMap(([orgName, orgSchema]) =>
            Object.keys(orgSchema.properties ?? {}).map((packageName) => [orgName, packageName] as const)
        );

        it.each(packages)("finds %s/%s by its org and name", (orgName, packageName) => {
            const expected = (schema[orgName].properties as Record<string, Property>)[packageName];
            expect(findPackageConfigSchema(schema, orgName, packageName)).toBe(expected);
        });
    });

    it("finds nothing for an org the schema does not hold", () => {
        expect(findPackageConfigSchema(SAME_NAME_DEPENDENCY, "other", "hello")).toBeUndefined();
    });

    it("without an org, uses the one org holding a package of that name", () => {
        expect(findPackageConfigSchema(OTHER_NAME_DEPENDENCY, undefined, "app")).toBe(
            (OTHER_NAME_DEPENDENCY.myorg.properties as Record<string, Property>).app
        );
    });

    it("without an org, finds nothing when several orgs hold a package of that name", () => {
        expect(findPackageConfigSchema(SAME_NAME_DEPENDENCY, undefined, "hello")).toBeUndefined();
    });

    it("finds nothing without a schema or a package name", () => {
        expect(findPackageConfigSchema(undefined, "zzz", "hello")).toBeUndefined();
        expect(findPackageConfigSchema(SAME_NAME_DEPENDENCY, "zzz", undefined)).toBeUndefined();
    });
});
