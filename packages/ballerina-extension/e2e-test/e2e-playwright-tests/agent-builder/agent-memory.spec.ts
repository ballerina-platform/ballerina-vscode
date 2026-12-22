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

import { expect, test } from '@playwright/test';
import { clickText, waitForSources } from '../api-integration/AgentToolApprovalUtils';
import {
    chooseMenuItem, clickButton, deleteTreeItem, fillEditor, initAgentProject, openAgent, openMemoryMenu, treeItem, view,
    waitForCode, waitForCodeRemoved, waitForConfig,
} from './agentUtils';

interface MemoryStoreCase {
    option: string;
    store: string;
    connection?: { field: string; value: string };
    code: string;
    config?: string;
}

const STORES: MemoryStoreCase[] = [
    {
        option: 'In Memory Short Term Memory Store',
        store: 'memStore',
        code: 'final ai:InMemoryShortTermMemoryStore memStore = check new ();',
    },
    {
        option: 'Amazon DynamoDB Short Term Memory Store',
        store: 'dynamoStore',
        connection: {
            field: 'dbConnection',
            value: '{region: "us-east-1", awsCredentials: {accessKeyId: "id", secretAccessKey: "secret"}}',
        },
        code: 'final dynamodb:ShortTermMemoryStore dynamoStore = check new ({region: dynamoStoreRegion,',
        config: 'dynamoStoreRegion = "us-east-1"',
    },
    {
        option: 'MSSQL Short Term Memory Store',
        store: 'mssqlStore',
        connection: { field: 'mssqlClient', value: '{database: "chat"}' },
        code: 'final mssql:ShortTermMemoryStore mssqlStore = check new ({database: mssqlStoreDatabase});',
        config: 'mssqlStoreDatabase = "chat"',
    },
    {
        option: 'PostgreSQL Short Term Memory Store',
        store: 'postgresStore',
        connection: { field: 'dbConnection', value: '{database: "chat"}' },
        code: 'final postgresql:ShortTermMemoryStore postgresStore = check new ({database: postgresStoreDatabase});',
        config: 'postgresStoreDatabase = "chat"',
    },
    {
        option: 'Redis Short Term Memory Store',
        store: 'redisStore',
        connection: { field: 'redisClient', value: '{connection: {host: "localhost", port: 6379}}' },
        code: 'final redis:ShortTermMemoryStore redisStore = check new ({connection: '
            + '{host: redisStoreConnectionHost, port: redisStoreConnectionPort}});',
        config: 'redisStoreConnectionHost = "localhost"',
    },
    {
        option: 'SQLite Short Term Memory Store',
        store: 'sqliteStore',
        connection: { field: 'dbConnection', value: '{url: "jdbc:sqlite:chat.db"}' },
        code: 'final sqlite:ShortTermMemoryStore sqliteStore = check new ({url: sqliteStoreUrl});',
        config: 'sqliteStoreUrl = "jdbc:sqlite:chat.db"',
    },
];

export default function createTests() {
    test.describe('Agent Builder Memory Store Tests', {}, async () => {
        initAgentProject();

        for (const { option, store, connection, code, config } of STORES) {
            test.describe.serial(option, () => {
                test(`Add memory with a new ${store}`, async () => {
                    await openAgent();
                    const frame = view();
                    await frame.getByTitle('Add Memory').click();
                    await clickText(frame, 'Create New Memory Store');
                    await clickText(frame, option);
                    if (connection) {
                        await frame.getByTestId(`ex-editor-${connection.field}`).getByTestId('expression-mode')
                            .click({ timeout: 60000 });
                        await fillEditor(connection.field, connection.value);
                    }
                    await frame.getByRole('textbox', { name: /^Memory Store Name/ }).fill(store);
                    await clickButton('Save');

                    // The memory form behind the store form reloads once the new store is selected.
                    await frame.locator('[data-testid^="ex-editor-"]', { hasText: store }).last()
                        .waitFor({ timeout: 120000 });
                    await frame.getByRole('textbox', { name: /^Memory Name/ }).fill('chatMemory');
                    await clickButton('Save');
                    await frame.getByTitle(`Memory store: ${store}`).waitFor({ timeout: 60000 });
                    await waitForCode(code, `final ai:ShortTermMemory chatMemory = check new (${store});`,
                        'memory = chatMemory');
                    if (config) {
                        await waitForConfig(config);
                    }
                });

                test(`Edit ${store}`, async () => {
                    await treeItem(store).click();
                    await view().getByText('Edit Memory Store').waitFor({ timeout: 60000 });
                    await fillEditor(connection ? 'maxMessagesPerKey' : 'size', '15');
                    await clickButton('Update Memory Store');
                    const edited = new RegExp(`${store} = check new \\([^;]*\\b15\\b`);
                    await waitForSources((source) => edited.test(source), `15 in ${store}`);
                });

                test(`Delete the memory that uses ${store}`, async () => {
                    await openAgent();
                    await openMemoryMenu();
                    await chooseMenuItem('delete');
                    await view().getByTitle('Add Memory').waitFor({ timeout: 60000 });
                    await expect(view().getByTitle(`Memory store: ${store}`)).toHaveCount(0);
                    await waitForCodeRemoved('chatMemory');
                });

                test(`Delete ${store}`, async () => {
                    await deleteTreeItem(store);
                    await waitForCodeRemoved(`${store} = check new`);
                });
            });
        }
    });
}
