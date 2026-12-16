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

import { Property } from "./model";

/**
 * Picks the current package's configurables out of a package config schema.
 *
 * The schema nests configurables by org, then package, and holds the configurables of the package's
 * dependencies too, so a dependency can share the package's name under another org. The org name picks
 * between packages of the same name.
 * A language server that sends no org name gets the one org holding a package of that name; when
 * several do, there is no telling which is the current package, so nothing is returned.
 *
 * @param schemaProperties The `properties` of the config schema: one entry per org.
 * @param orgName The current package's org, if the language server sent it.
 * @param packageName The current package's name.
 */
export function findPackageConfigSchema(
    schemaProperties: Record<string, Property> | undefined,
    orgName: string | undefined,
    packageName: string | undefined
): Property | undefined {
    if (!schemaProperties || !packageName) {
        return undefined;
    }
    const packageOf = (org: Property | undefined): Property | undefined =>
        (org?.properties as Record<string, Property> | undefined)?.[packageName];
    if (orgName) {
        return packageOf(schemaProperties[orgName]);
    }
    const matches = Object.values(schemaProperties)
        .map(packageOf)
        .filter((pkg): pkg is Property => pkg !== undefined);
    return matches.length === 1 ? matches[0] : undefined;
}
