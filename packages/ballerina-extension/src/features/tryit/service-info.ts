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

import { toFileSystemPath } from "./file-path";
import { ServiceType } from "./service-type";

export interface ServiceInfo {
    name?: string;
    basePath: string;
    filePath: string;
    port?: number;
    type: ServiceType;
    listener: {
        name: string;
        port?: string;
    };
}

export interface ServiceMetadata {
    basePath: string;
    listener: string;
}

// Builds the service from the CodeLens's details when the design model has none for it, as for a
// single .bal file. The CodeLens passes the file as a file: URI; the OpenAPI call needs a path.
export function createServiceInfoFromMetadata(serviceMetadata: ServiceMetadata, workspaceRoot: string, filepath?: string): ServiceInfo {
    let listenerPort: string | undefined;
    let listenerName = serviceMetadata.listener;

    // Check if it's an anonymous listener format like 'new http:Listener(9090)'
    const anonymousListenerMatch = serviceMetadata.listener.match(/new http:Listener\((\d+)\)/);
    if (anonymousListenerMatch) {
        listenerPort = anonymousListenerMatch[1];
        listenerName = serviceMetadata.listener;
    }

    // Determine service type - default to HTTP for now since we don't have type info in metadata
    // This could be enhanced to detect other types based on listener or basePath patterns
    const serviceType = ServiceType.HTTP;

    // Generate a service name from the basePath
    const serviceName = serviceMetadata.basePath === '/' ? '/' : serviceMetadata.basePath.replace(/^\/+|\/+$/g, '').replace(/\//g, '_') || 'Service';

    return {
        name: serviceName,
        basePath: serviceMetadata.basePath,
        filePath: filepath ? toFileSystemPath(filepath) : workspaceRoot,
        type: serviceType,
        listener: {
            name: listenerName,
            port: listenerPort
        }
    };
}
