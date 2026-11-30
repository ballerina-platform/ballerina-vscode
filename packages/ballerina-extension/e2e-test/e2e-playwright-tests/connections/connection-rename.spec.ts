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
import { Frame, Locator, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { BI_INTEGRATOR_LABEL, BI_WEBVIEW_NOT_FOUND_ERROR, initTest, page, logStep, newProjectPath } from '../utils/helpers';
import { switchToIFrame, Form } from '@wso2/playwright-vscode-tester';
import { ProjectExplorer } from '../utils/pages';
import { DEFAULT_PROJECT_NAME } from '../utils/helpers/constants';
import { waitForBISidebarTreeView } from '../utils/helpers/sidebar';

// A one-line connection: an in-place rename changes the length of the line its range ends on, so a
// save with the range read when the form opened would leave text behind or cut into it (#2830).
const PROJECT_TEMPLATE = path.join(__dirname, '..', 'data', 'c08_rename_project');
const CONNECTIONS_FILE = path.join(newProjectPath, 'connections.bal');

const readConnections = (): string => fs.readFileSync(CONNECTIONS_FILE, 'utf8');

/** Puts a project file back as the template has it, so a test does not depend on an earlier one. */
function resetFromTemplate(file: string): void {
    fs.copyFileSync(path.join(PROJECT_TEMPLATE, file), path.join(newProjectPath, file));
}

/** Waits until connections.bal satisfies `check`; fails with the file's content if it never does. */
async function waitForConnections(check: (src: string) => boolean, what: string, timeoutMs = 60000): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    let src = '';
    while (Date.now() < deadline) {
        src = readConnections();
        if (check(src)) {
            return src;
        }
        await page.page.waitForTimeout(500);
    }
    throw new Error(`connections.bal never showed ${what}. Content:\n${src}`);
}

/** The declarations of connections.bal, one per entry, with the import and blank lines left out. */
const declarations = (src: string): string[] =>
    src.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('import '));

/** Click until `expected` shows: diagram nodes drop a click whose pointer moved (drag tolerance). */
async function clickUntil(node: Locator, expected: Locator, description: string, attempts = 5): Promise<void> {
    for (let attempt = 0; attempt < attempts; attempt++) {
        await node.click({ timeout: 15000 }).catch(() => { /* re-rendering; retry */ });
        if (await expected.waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false)) {
            return;
        }
    }
    throw new Error(`Clicking the ${description} did not open the expected view after ${attempts} attempts`);
}

export default function createTests() {
    // Not serial: each test starts from the template's source, so one failure does not hide the others.
    test.describe('In-place rename then save (#2830)', {}, async () => {
        initTest(true, true, undefined, undefined, PROJECT_TEMPLATE);

        let artifactWebView: Frame;

        /** Opens the edit form of the connection `name` from the architecture diagram. */
        async function openConnection(name: string): Promise<void> {
            artifactWebView = await switchToIFrame(BI_INTEGRATOR_LABEL, page.page, 60000);
            if (!artifactWebView) {
                throw new Error(BI_WEBVIEW_NOT_FOUND_ERROR);
            }
            const connectionNode = artifactWebView.locator(`[data-testid="connection-node-${name}"]`);
            const homeButton = artifactWebView.locator('[data-testid="home-button"]');
            for (let attempt = 0; attempt < 5; attempt++) {
                if (await connectionNode.isVisible().catch(() => false)) {
                    break;
                }
                await homeButton.click({ force: true, timeout: 10000 }).catch(() => { /* already home */ });
                await connectionNode.waitFor({ state: 'visible', timeout: 15000 }).catch(() => { /* retry */ });
            }
            await clickUntil(connectionNode, artifactWebView.locator('div[data-testid="ex-editor-url"]'), `${name} connection node`);
        }

        /** Renames the connection in place through the name field's Rename control. */
        async function renameInPlace(from: string, to: string): Promise<void> {
            await artifactWebView.locator('vscode-button[title="Rename"]').first().click();
            await artifactWebView.getByText('Note: Renaming will update all references across the project')
                .waitFor({ timeout: 15000 });
            // While renaming, the name field (key `variable`) is the only text field with that id; its
            // real <input> sits in the shadow root, which Playwright's CSS engine pierces.
            const nameBox = artifactWebView.locator('vscode-text-field#variable input').first();
            await nameBox.waitFor({ timeout: 15000 });
            await nameBox.fill(to);
            // The first Save belongs to the rename controls; the form's own button is "Update Connection".
            await artifactWebView.getByRole('button', { name: 'Save', exact: true }).first().click();
            // The rename is written straight to the source, before the form is saved.
            await waitForConnections((src) => src.includes(` ${to} = check new`) && !src.includes(` ${from} = check new`),
                `the in-place rename ${from} -> ${to}`);
        }

        /** Sets the url and clicks Update Connection. */
        async function updateUrl(url: string): Promise<void> {
            const form = new Form(page.page, BI_INTEGRATOR_LABEL, artifactWebView);
            await form.switchToFormView(false, artifactWebView);
            await form.fill({
                values: {
                    'url': {
                        type: 'cmEditor',
                        value: url,
                        additionalProps: { clickLabel: true, switchMode: 'primary-mode', window: global.window }
                    }
                }
            });
            await artifactWebView.getByRole('button', { name: /Update Connection/i }).last().click({ force: true });
        }

        test('Open the project', async () => {
            await waitForBISidebarTreeView(page, 60000);
            const projectExplorer = new ProjectExplorer(page.page);
            await projectExplorer.init().catch(() => undefined);
            await page.page.locator(ProjectExplorer.treeItemSelector(DEFAULT_PROJECT_NAME)).first()
                .waitFor({ timeout: 90000 });
        });

        test('Rename to a longer name, then update the connection', async () => {
            logStep('Rename httpClient -> petStoreHttpClient in place, change the url, Update Connection');
            resetFromTemplate('connections.bal');
            await openConnection('httpClient');
            await renameInPlace('httpClient', 'petStoreHttpClient');
            await updateUrl('"https://foo.bar/longer"');

            const src = await waitForConnections((s) => s.includes('https://foo.bar/longer'), 'the updated url');
            const decls = declarations(src);
            logStep(`connections.bal after save:\n${src}`);
            const expected = 'final http:Client petStoreHttpClient = check new ("https://foo.bar/longer");';
            if (decls.length !== 1 || decls[0] !== expected) {
                throw new Error(`Expected exactly:\n${expected}\nGot:\n${decls.join('\n')}`);
            }
        });

        test('Rename to a shorter name, then update the connection', async () => {
            // Starts from the connection's current name: the diagram does not pick up a reset made on disk.
            const current = /final http:Client (\w+) =/.exec(readConnections())?.[1] ?? 'httpClient';
            logStep(`Rename ${current} -> pc in place, change the url, Update Connection`);
            await openConnection(current);
            await renameInPlace(current, 'pc');
            await updateUrl('"https://foo.bar/shorter"');

            const src = await waitForConnections((s) => s.includes('https://foo.bar/shorter'), 'the updated url');
            const decls = declarations(src);
            logStep(`connections.bal after save:\n${src}`);
            const expected = 'final http:Client pc = check new ("https://foo.bar/shorter");';
            if (decls.length !== 1 || decls[0] !== expected) {
                throw new Error(`Expected exactly:\n${expected}\nGot:\n${decls.join('\n')}`);
            }
        });

        // The flow diagram already swaps in a fresh range after a rename; the fix must not shift it twice.
        test('Flow diagram: rename a variable in place, then save the node', async () => {
            logStep('Open the automation, rename count -> itemCount in place, change its value, Save');
            resetFromTemplate('automation.bal');
            const explorer = new ProjectExplorer(page.page);
            const automation = await explorer.findItem([DEFAULT_PROJECT_NAME, 'Entry Points', 'main'], 60000);
            await automation.click();
            artifactWebView = await switchToIFrame(BI_INTEGRATOR_LABEL, page.page, 60000);
            const canvas = artifactWebView.locator('[data-testid="bi-diagram-canvas"]');
            await canvas.waitFor({ state: 'visible', timeout: 60000 });
            const rename = artifactWebView.locator('vscode-button[title="Rename"]').first();
            await clickUntil(canvas.getByText('Declare Variable', { exact: true }).first(), rename, 'count variable node');
            await rename.click();
            const nameBox = artifactWebView.locator('vscode-text-field#variable input').first();
            await nameBox.waitFor({ timeout: 15000 });
            await nameBox.fill('itemCount');
            await artifactWebView.getByRole('button', { name: 'Save', exact: true }).first().click();
            const file = path.join(newProjectPath, 'automation.bal');
            const waitForAutomation = async (check: (s: string) => boolean, what: string): Promise<string> => {
                const deadline = Date.now() + 60000;
                let src = '';
                while (Date.now() < deadline) {
                    src = fs.readFileSync(file, 'utf8');
                    if (check(src)) {
                        return src;
                    }
                    await page.page.waitForTimeout(500);
                }
                throw new Error(`automation.bal never showed ${what}. Content:\n${src}`);
            };
            await waitForAutomation((s) => s.includes('int itemCount = 5;'), 'the in-place rename');

            const form = new Form(page.page, BI_INTEGRATOR_LABEL, artifactWebView);
            await form.switchToFormView(false, artifactWebView);
            // The expression editor can drop a fill made while it is still mounting: fill until it shows the value.
            const expression = artifactWebView.locator('div[data-testid="ex-editor-expression"] .cm-content').first();
            for (let attempt = 0; attempt < 3; attempt++) {
                await form.fill({
                    values: {
                        'expression': {
                            type: 'cmEditor',
                            value: '42',
                            additionalProps: { clickLabel: true, switchMode: 'primary-mode', window: global.window }
                        }
                    }
                });
                if (((await expression.textContent().catch(() => '')) ?? '').trim() === '42') {
                    break;
                }
                await page.page.waitForTimeout(1000);
            }
            await artifactWebView.getByRole('button', { name: 'Save', exact: true }).last().click({ force: true });
            const src = await waitForAutomation((s) => s.includes('= 42;'), 'the saved value');
            logStep(`automation.bal after save:\n${src}`);
            const body = src.split(/\r?\n/).map((l) => l.trim());
            if (!body.includes('int itemCount = 42;')
                || !body.includes('log:printInfo("count", count = itemCount);')) {
                throw new Error(`Unexpected automation.bal after save:\n${src}`);
            }
        });

        // `greet(int a, int b = a, string c = "hi")`: renaming `a` also renames the reference in `b`'s
        // default, on the same line, so `c` moves by twice the change. Its rename must still land on it.
        test('Function form: rename two parameters in place, then save the function', async () => {
            logStep('Open greet, rename a -> abc and then c -> cee in place, Save');
            resetFromTemplate('functions.bal');
            const file = path.join(newProjectPath, 'functions.bal');
            const waitForFunctions = async (check: (s: string) => boolean, what: string): Promise<string> => {
                const deadline = Date.now() + 60000;
                let src = '';
                while (Date.now() < deadline) {
                    src = fs.readFileSync(file, 'utf8');
                    if (check(src)) {
                        return src;
                    }
                    await page.page.waitForTimeout(500);
                }
                throw new Error(`functions.bal never showed ${what}. Content:\n${src}`);
            };
            const explorer = new ProjectExplorer(page.page);
            const greet = await explorer.findItem([DEFAULT_PROJECT_NAME, 'Functions', 'greet'], 60000);
            await greet.click();
            artifactWebView = await switchToIFrame(BI_INTEGRATOR_LABEL, page.page, 60000);
            const configure = artifactWebView.getByRole('button', { name: /Configure/ }).first();
            await configure.waitFor({ timeout: 60000 });
            await clickUntil(configure, artifactWebView.locator('[data-testid="a-item"]'), 'Configure button');

            const renameParam = async (from: string, to: string) => {
                await artifactWebView.locator(`[data-testid="${from}-item"] .codicon-edit`).first().click();
                // The parameter's name field, once its editor is open; its Rename sits in the same row
                // (the function's own name has a Rename too).
                const paramName = artifactWebView.locator('vscode-text-field#variable');
                await paramName.waitFor({ timeout: 15000 });
                const rename = paramName.locator('xpath=ancestor::*[.//vscode-button[@title="Rename"]][1]')
                    .locator('vscode-button[title="Rename"]').first();
                await rename.click();
                const nameBox = artifactWebView.locator('vscode-text-field#variable:not([readonly]) input').first();
                await nameBox.waitFor({ timeout: 15000 });
                await nameBox.fill(to);
                // The rename's own Save comes first; then the parameter editor's.
                await artifactWebView.getByRole('button', { name: 'Save', exact: true }).first().click();
                const failed = artifactWebView.getByText(/Could not rename/);
                const outcome = await Promise.race([
                    nameBox.waitFor({ state: 'detached', timeout: 30000 }).then(() => 'renamed'),
                    failed.waitFor({ timeout: 30000 }).then(() => 'failed'),
                ]);
                if (outcome === 'failed') {
                    throw new Error(`Renaming ${from} -> ${to} failed in the form: "Could not rename". ` +
                        `functions.bal:\n${fs.readFileSync(file, 'utf8')}`);
                }
                await artifactWebView.getByRole('button', { name: 'Save', exact: true }).first().click();
                await artifactWebView.locator(`[data-testid="${to}-item"]`).waitFor({ timeout: 15000 });
            };

            await renameParam('a', 'abc');
            await waitForFunctions((s) => s.includes('int abc, int b = abc,'), 'the rename of a');
            await renameParam('c', 'cee');
            await waitForFunctions((s) => s.includes(
                'public function greet(int abc, int b = abc, string cee = "hi") returns string {'), 'the rename of c');

            await artifactWebView.getByRole('button', { name: 'Save', exact: true }).last().click({ force: true });
            await page.page.waitForTimeout(3000);
            const src = await waitForFunctions((s) => s.includes('return cee'), 'the saved function');
            logStep(`functions.bal after save:\n${src}`);
            // The renamed names and the body must survive the save. The defaults are not checked: the
            // function form drops parameter defaults on any save, rename or not (a separate issue).
            const lines = src.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            const signature = /^public function greet\(\s*int abc, int b( = abc)?, string cee( = "hi")?\) returns string\s*\{$/;
            if (lines.length !== 3 || !signature.test(lines[0])
                || lines[1] !== 'return cee + b.toString();' || lines[2] !== '}') {
                throw new Error(`Unexpected functions.bal after save:\n${src}`);
            }
        });
    });
}
