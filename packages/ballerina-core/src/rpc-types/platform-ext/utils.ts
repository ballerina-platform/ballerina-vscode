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

import { DevantScopes } from "@wso2/wso2-platform-core";
import { SCOPE } from "../../interfaces/shared-types";
import { findScope, findScopeByModule, findServiceScope } from "../../utils/identifier-utils";

/**
 * Project scope -> Devant scope. The Devant lookups below are derived from the project ones in
 * `utils/identifier-utils.ts` through this table, so the desktop and the Devant deploy always give a
 * service the same type; a new {@link SCOPE} fails this table to compile until it is mapped.
 */
const SCOPE_TO_DEVANT_SCOPE: Record<SCOPE, DevantScopes> = {
    [SCOPE.AUTOMATION]: DevantScopes.AUTOMATION,
    [SCOPE.INTEGRATION_AS_API]: DevantScopes.INTEGRATION_AS_API,
    [SCOPE.EVENT_INTEGRATION]: DevantScopes.EVENT_INTEGRATION,
    [SCOPE.FILE_INTEGRATION]: DevantScopes.FILE_INTEGRATION,
    [SCOPE.AI_AGENT]: DevantScopes.AI_AGENT,
    [SCOPE.MCP]: DevantScopes.MCP,
    [SCOPE.WORKFLOW]: DevantScopes.WORKFLOW,
    [SCOPE.LIBRARY]: DevantScopes.LIBRARY,
    [SCOPE.ANY]: DevantScopes.ANY,
};

const toDevantScope = (scope: SCOPE | undefined): DevantScopes | undefined =>
    scope ? SCOPE_TO_DEVANT_SCOPE[scope] : undefined;

/** The Devant counterpart of {@link findScopeByModule}. */
export function findDevantScopeByModule(moduleName: string): DevantScopes | undefined {
    return toDevantScope(findScopeByModule(moduleName));
}

/** The Devant counterpart of {@link findScope}. */
export function findDevantScope(triggerKind: string | undefined, moduleName: string): DevantScopes | undefined {
    return toDevantScope(findScope(triggerKind, moduleName));
}

/** The Devant counterpart of {@link findServiceScope}. */
export function findServiceDevantScope(triggerKind: string | undefined, moduleName: string): DevantScopes {
    return SCOPE_TO_DEVANT_SCOPE[findServiceScope(triggerKind, moduleName)];
}
