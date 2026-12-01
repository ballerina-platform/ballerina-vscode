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

// In-place renames (IdentifierEditor) edit the source at once; the form must then save its node at the range the
// node has now, not the one it read when it opened (wso2/product-integrator#2830). Each declaration in the fixture
// ends with a comment on the same line, so a save at a stale range either leaves part of the old declaration
// before it or cuts into it. Each test works on its own declaration, so none depends on another's outcome.
const PROJECT_TEMPLATE = path.join(__dirname, '..', 'data', 'in_place_rename_project');
const CONNECTIONS_FILE = path.join(newProjectPath, 'connections.bal');
const AUTOMATION_FILE = path.join(newProjectPath, 'automation.bal');
const FUNCTIONS_FILE = path.join(newProjectPath, 'functions.bal');
// Not formatted: the first rename formats it, which removes blank lines and so moves what follows them.
const CLIENTS_FILE = path.join(newProjectPath, 'clients.bal');

/** Puts a project file back as the template has it, before a test opens the artifact it holds. */
function resetFromTemplate(file: string): void {
    fs.copyFileSync(path.join(PROJECT_TEMPLATE, file), path.join(newProjectPath, file));
}

/** Waits until `file` satisfies `check`; fails with the file's content if it never does. */
async function waitForFile(file: string, check: (src: string) => boolean, what: string, timeoutMs = 60000): Promise<string> {
    const deadline = Date.now() + timeoutMs;
    let src = '';
    while (Date.now() < deadline) {
        src = fs.readFileSync(file, 'utf8');
        if (check(src)) {
            return src;
        }
        await page.page.waitForTimeout(500);
    }
    throw new Error(`${path.basename(file)} never showed ${what}. Content:\n${src}`);
}

/**
 * Clicks a form's Save once it is enabled, as a person would. After an in-place rename the form validates and the
 * diagram refreshes; meanwhile Save reads "Validating..." or is disabled, and a click on it is dropped.
 */
async function clickSaveWhenEnabled(view: Frame, timeoutMs = 30000): Promise<void> {
    const save = view.getByRole('button', { name: 'Save', exact: true }).last();
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (await save.count() > 0 && await save.getAttribute('disabled') === null) {
            await save.click({ force: true });
            return;
        }
        await page.page.waitForTimeout(250);
    }
    throw new Error('Save was never enabled');
}

/** The trimmed lines of `src` that declare connections. */
const declarations = (src: string): string[] =>
    src.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.startsWith('final http:Client '));

/**
 * Renames the identifier of field `key` in place through its Rename control (IdentifierEditor), and
 * resolves to whether the rename went through or the editor reported "Could not rename".
 */
async function renameField(frame: Frame, key: string, to: string): Promise<'renamed' | 'failed'> {
    await frame.locator(`[data-testid="${key}-rename"]`).first().click();
    // The text field keeps its <input> in a shadow root, which Playwright's CSS engine pierces.
    const input = frame.locator(`[data-testid="${key}-rename-input"] input`).first();
    await input.waitFor({ timeout: 15000 });
    // The editor puts the current name in once it has mounted; a fill before that is appended to it.
    for (let i = 0; i < 20 && !(await input.inputValue().catch(() => '')); i++) {
        await frame.page().waitForTimeout(250);
    }
    for (let attempt = 0; attempt < 3 && (await input.inputValue().catch(() => '')) !== to; attempt++) {
        await input.fill(to);
    }
    if ((await input.inputValue()) !== to) {
        throw new Error(`The rename box of ${key} shows "${await input.inputValue()}", not "${to}"`);
    }
    await frame.locator(`[data-testid="${key}-rename-save"]`).first().click();
    return Promise.race([
        input.waitFor({ state: 'detached', timeout: 30000 }).then(() => 'renamed' as const),
        frame.getByText(/Could not rename/).waitFor({ timeout: 30000 }).then(() => 'failed' as const),
    ]);
}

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
        async function renameInPlace(from: string, to: string, file = CONNECTIONS_FILE): Promise<void> {
            if (await renameField(artifactWebView, 'variable', to) === 'failed') {
                throw new Error(`Renaming ${from} -> ${to} failed in the form: "Could not rename"`);
            }
            // The rename is written straight to the source, before the form is saved.
            await waitForFile(file, (src) => new RegExp(`\\s${to} =`).test(src) && !src.includes(` ${from} `),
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
            await openConnection('httpClient');
            await renameInPlace('httpClient', 'petStoreHttpClient');
            await updateUrl('"https://foo.bar/longer"');

            const src = await waitForFile(CONNECTIONS_FILE, (s) => s.includes('https://foo.bar/longer'), 'the updated url');
            logStep(`connections.bal after save:\n${src}`);
            const expected = 'final http:Client petStoreHttpClient = check new ("https://foo.bar/longer"); // renamed to a longer name';
            if (!declarations(src).includes(expected) || declarations(src).length !== 2) {
                throw new Error(`Expected the line:\n${expected}\nGot:\n${declarations(src).join('\n')}`);
            }
        });

        // The stale range ends past the new end of the declaration, so a save with it cuts into the comment after it.
        test('Rename to a shorter name, then update the connection', async () => {
            logStep('Rename petStoreClient -> pc in place, change the url, Update Connection');
            await openConnection('petStoreClient');
            await renameInPlace('petStoreClient', 'pc');
            await updateUrl('"https://foo.bar/shorter"');

            const src = await waitForFile(CONNECTIONS_FILE, (s) => s.includes('https://foo.bar/shorter'), 'the updated url');
            logStep(`connections.bal after save:\n${src}`);
            const expected = 'final http:Client pc = check new ("https://foo.bar/shorter"); // renamed to a shorter name';
            if (!declarations(src).includes(expected) || declarations(src).length !== 2) {
                throw new Error(`Expected the line:\n${expected}\nGot:\n${declarations(src).join('\n')}`);
            }
        });

        // clients.bal is not formatted: the rename formats it, removing two of the blank lines above the connection, so
        // the connection moves up two lines as well as getting shorter. A save at the range read at load, or at one
        // moved by the rename's edits alone, writes over the wrong lines.
        test('Rename a connection the formatting moves up, then update it', async () => {
            logStep('Rename spacedClient -> sc in place, change the url, Update Connection');
            await openConnection('spacedClient');
            await renameInPlace('spacedClient', 'sc', CLIENTS_FILE);
            await updateUrl('"https://foo.bar/moved"');

            const src = await waitForFile(CLIENTS_FILE, (s) => s.includes('https://foo.bar/moved'), 'the updated url');
            logStep(`clients.bal after save:\n${src}`);
            const lines = src.split(/\r?\n/).map((line) => line.trimEnd());
            const expected = [
                'import ballerina/http;',
                '',
                'final http:Client sc = check new ("https://foo.bar/moved"); // moved up by the formatting',
                'final http:Client splitClient =',
                '    check new ("https://foo.bar/split"); // on two lines',
            ];
            if (lines.filter(Boolean).length !== 4 || expected.some((line, i) => lines[i] !== line)) {
                throw new Error(`Expected clients.bal to start:\n${expected.join('\n')}\nGot:\n${src}`);
            }
        });

        // A declaration over two lines: the range spans them, and the save must replace both, not one.
        test('Rename a connection declared over two lines, then update it', async () => {
            logStep('Rename splitClient -> sp in place, change the url, Update Connection');
            await openConnection('splitClient');
            await renameInPlace('splitClient', 'sp', CLIENTS_FILE);
            await updateUrl('"https://foo.bar/two-lines"');

            const src = await waitForFile(CLIENTS_FILE, (s) => s.includes('https://foo.bar/two-lines'), 'the updated url');
            logStep(`clients.bal after save:\n${src}`);
            // The save may write the declaration on one line or two; what matters is that it replaced all of it.
            const words = src.replace(/\s+/g, ' ').trim();
            const declaration = /final http:Client sp = check new \("https:\/\/foo\.bar\/two-lines"\); \/\/ on two lines$/;
            if (!declaration.test(words) || (src.match(/check new/g) ?? []).length !== 2 || src.includes('foo.bar/split')) {
                throw new Error(`Unexpected clients.bal after save:\n${src}`);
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
            await clickUntil(canvas.getByText('Declare Variable', { exact: true }).first(),
                artifactWebView.locator('[data-testid="variable-rename"]'), 'count variable node');
            if (await renameField(artifactWebView, 'variable', 'itemCount') === 'failed') {
                throw new Error('Renaming count -> itemCount failed in the form: "Could not rename"');
            }
            await waitForFile(AUTOMATION_FILE, (s) => s.includes('int itemCount = 5;'), 'the in-place rename');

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
            await clickSaveWhenEnabled(artifactWebView);
            const src = await waitForFile(AUTOMATION_FILE, (s) => s.includes('= 42;'), 'the saved value');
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
            const explorer = new ProjectExplorer(page.page);
            const greet = await explorer.findItem([DEFAULT_PROJECT_NAME, 'Functions', 'greet'], 60000);
            await greet.click();
            artifactWebView = await switchToIFrame(BI_INTEGRATOR_LABEL, page.page, 60000);
            const configure = artifactWebView.getByRole('button', { name: /Configure/ }).first();
            await configure.waitFor({ timeout: 60000 });
            await clickUntil(configure, artifactWebView.locator('[data-testid="a-item"]'), 'Configure button');

            const renameParam = async (from: string, to: string) => {
                await artifactWebView.locator(`[data-testid="${from}-edit"]`).first().click();
                // The parameter's name has key `variable`; the function's own name is `functionName`.
                await artifactWebView.locator('[data-testid="variable-rename"]').waitFor({ timeout: 15000 });
                if (await renameField(artifactWebView, 'variable', to) === 'failed') {
                    throw new Error(`Renaming ${from} -> ${to} failed in the form: "Could not rename". ` +
                        `functions.bal:\n${fs.readFileSync(FUNCTIONS_FILE, 'utf8')}`);
                }
                // With the rename controls closed, the first Save is the parameter editor's.
                await artifactWebView.getByRole('button', { name: 'Save', exact: true }).first().click();
                await artifactWebView.locator(`[data-testid="${to}-item"]`).waitFor({ timeout: 15000 });
            };

            await renameParam('a', 'abc');
            await waitForFile(FUNCTIONS_FILE, (s) => s.includes('int abc, int b = abc,'), 'the rename of a');
            await renameParam('c', 'cee');
            await waitForFile(FUNCTIONS_FILE, (s) => s.includes(
                'public function greet(int abc, int b = abc, string cee = "hi") returns string {'), 'the rename of c');

            // A description only the save writes, so the check below sees the saved source, not the renamed one.
            await artifactWebView.locator('[data-testid="textarea-functionNameDescription"] textarea').fill('Greets a person.');
            await clickSaveWhenEnabled(artifactWebView);
            const src = await waitForFile(FUNCTIONS_FILE, (s) => s.includes('# Greets a person.'), 'the saved function');
            logStep(`functions.bal after save:\n${src}`);
            // The renamed names and the body must survive the save. The defaults are not checked: the
            // function form drops parameter defaults on any save, rename or not (a separate issue).
            const lines = src.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            const signature = /^public function greet\(\s*int abc, int b( = abc)?, string cee( = "hi")?\) returns string\s*\{$/;
            if (lines.length !== 4 || lines[0] !== '# Greets a person.' || !signature.test(lines[1])
                || lines[2] !== 'return cee + b.toString();' || lines[3] !== '}') {
                throw new Error(`Unexpected functions.bal after save:\n${src}`);
            }
        });
    });
}
