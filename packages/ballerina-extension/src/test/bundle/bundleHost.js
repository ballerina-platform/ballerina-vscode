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

// Child process for bridgeBundle.test.ts: loads the built extension bundle the way the VS Code
// extension host does, with `vscode` stubbed, then starts the bridge server through the same
// command the WSO2 Integrator form calls. Prints `BRIDGE <json>` with host, port and token on
// stdout and keeps running until the test kills it. Plain JS so it runs on the bundle without
// ts-jest or Jest's module registry in between.

const fs = require('fs');
const Module = require('module');
const path = require('path');

const bundle = path.resolve(process.argv[2]);
const commands = new Map();

// A `vscode` stand-in that accepts any property access or call. Activation runs as far as it
// can on it; only the commands it registers matter here.
function stub(name) {
    const fn = function () { return stub(`${name}()`); };
    return new Proxy(fn, {
        get(_target, prop) {
            if (prop === 'then') { return undefined; }
            if (prop === Symbol.toPrimitive) { return () => ''; }
            if (prop === Symbol.iterator) { return function* () { /* empty */ }; }
            if (prop === 'dispose') { return () => undefined; }
            if (name === 'vscode.commands' && prop === 'registerCommand') {
                return (id, callback) => {
                    commands.set(id, callback);
                    return { dispose() { /* nothing to release */ } };
                };
            }
            return stub(`${name}.${String(prop)}`);
        },
        apply() { return stub(`${name}()`); },
        construct() { return stub(`new ${name}`); },
    });
}

const vscode = stub('vscode');
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
    return request === 'vscode' ? vscode : originalLoad.call(this, request, ...rest);
};

// Activation fails part-way on the stub; its rejections are expected and not what is tested.
process.on('unhandledRejection', () => undefined);
// An exception thrown while serving a request is the failure under test. Write it synchronously:
// on macOS a pipe write is asynchronous, and the default handler's text is lost when it exits.
process.on('uncaughtException', (error) => {
    fs.writeSync(2, `${error && error.stack || error}\n`);
    process.exit(1);
});

// The test points HOME at a throwaway directory; keep activation's storage in it too.
const storage = { fsPath: process.env.HOME };
const context = new Proxy({
    subscriptions: [],
    extensionPath: path.dirname(path.dirname(bundle)),
    extensionUri: storage,
    globalStorageUri: storage,
    storageUri: storage,
    logUri: storage,
}, {
    get(target, prop) { return prop in target ? target[prop] : stub(`context.${String(prop)}`); },
});

const extension = require(bundle);
try {
    const activation = extension.activate(context);
    if (activation && typeof activation.catch === 'function') { activation.catch(() => undefined); }
} catch {
    // Same as above: only the registered commands are needed.
}

const bootstrap = commands.get('ballerina.getBiFormWsBootstrap');
if (!bootstrap) {
    console.error('ballerina.getBiFormWsBootstrap was not registered during activation');
    process.exit(2);
}
Promise.resolve(bootstrap()).then(
    (info) => console.log(`BRIDGE ${JSON.stringify(info)}`),
    (error) => { console.error(`bootstrap failed: ${error && error.stack || error}`); process.exit(3); },
);
