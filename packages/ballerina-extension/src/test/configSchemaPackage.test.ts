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

import { loadFixtures } from "@wso2/test-config/fixtures";
import { Property } from "../features/config-generator/model";
import { findPackageConfigSchema } from "../features/config-generator/packageSchema";

// A config schema as the language server sends it for a package, and the package it was sent for.
// The schema holds the configurables of the package's dependencies too, keyed by org then package.
interface ConfigSchemaFixture {
    description: string;
    orgName: string;
    packageName: string;
    // The configurables the package declares itself, written out so the lookup is checked against them.
    expectedConfigurables: string[];
    configSchema: { properties: Record<string, Property> };
}

const fixtures = loadFixtures<ConfigSchemaFixture>(__dirname, "fixtures", "config-schema");

const packagesOf = (org: Property): Record<string, Property> => (org.properties ?? {}) as Record<string, Property>;

const schemaOf = (name: string): ConfigSchemaFixture => {
    const fixture = fixtures.find((f) => f.name === name);
    if (!fixture) {
        throw new Error(`Missing config-schema fixture ${name}`);
    }
    return fixture.data;
};

describe("findPackageConfigSchema", () => {
    it("has fixtures to run", () => {
        expect(fixtures.length).toBeGreaterThan(0);
    });

    describe.each(fixtures.map((f) => [f.name, f.data] as const))("%s", (_, fixture) => {
        const schema = fixture.configSchema.properties;
        const packages = Object.entries(schema).flatMap(([orgName, org]) =>
            Object.keys(packagesOf(org)).map((packageName) => [orgName, packageName] as const)
        );

        it.each(packages)("finds %s/%s by its org and name", (orgName, packageName) => {
            expect(findPackageConfigSchema(schema, orgName, packageName)).toBe(packagesOf(schema[orgName])[packageName]);
        });

        it("finds the configurables of the package the schema was sent for", () => {
            const found = findPackageConfigSchema(schema, fixture.orgName, fixture.packageName);
            expect(Object.keys(found?.properties ?? {})).toEqual(fixture.expectedConfigurables);
        });
    });

    it("finds nothing for an org the schema does not hold", () => {
        expect(findPackageConfigSchema(schemaOf("issue-589").configSchema.properties, "other", "hello")).toBeUndefined();
    });

    it("without an org, uses the one org holding a package of that name", () => {
        const schema = schemaOf("dependency-org-first").configSchema.properties;
        expect(findPackageConfigSchema(schema, undefined, "app")).toBe(packagesOf(schema.myorg).app);
    });

    it("without an org, finds nothing when several orgs hold a package of that name", () => {
        expect(findPackageConfigSchema(schemaOf("issue-589").configSchema.properties, undefined, "hello")).toBeUndefined();
    });

    it("finds nothing without a schema or a package name", () => {
        const schema = schemaOf("issue-589").configSchema.properties;
        expect(findPackageConfigSchema(undefined, "zzz", "hello")).toBeUndefined();
        expect(findPackageConfigSchema(schema, "zzz", undefined)).toBeUndefined();
    });
});
