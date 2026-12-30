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

import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { quoteForShell, shellFamily } from '../utils/shell-quote';

const POSIX = '/bin/zsh';
const FISH = '/usr/local/bin/fish';
const PWSH = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';
const CMD = 'C:\\Windows\\System32\\cmd.exe';

describe('shellFamily', () => {
    it('classifies common shells regardless of path or platform', () => {
        expect(shellFamily('/bin/bash', 'linux')).toBe('posix');
        expect(shellFamily('/bin/zsh', 'darwin')).toBe('posix');
        expect(shellFamily('C:\\Windows\\System32\\wsl.exe', 'win32')).toBe('posix');
        expect(shellFamily('/usr/local/bin/fish', 'darwin')).toBe('fish');
        expect(shellFamily('C:\\...\\pwsh.exe', 'win32')).toBe('powershell');
        expect(shellFamily('powershell.exe', 'win32')).toBe('powershell');
        expect(shellFamily('C:\\Windows\\System32\\cmd.exe', 'win32')).toBe('cmd');
    });

    it('falls back by platform for an unknown or empty shell', () => {
        expect(shellFamily('', 'win32')).toBe('cmd');
        expect(shellFamily(undefined, 'darwin')).toBe('posix');
        expect(shellFamily('/opt/weird/shell', 'linux')).toBe('posix');
    });
});

describe('quoteForShell — ordinary values are unchanged', () => {
    // Plain paths and flags must come out byte-for-byte identical on every shell, so existing
    // command lines do not change.
    const plain = ['/home/user/project', '--all', 'build', 'app-v1.2.0', ''];
    for (const shell of [POSIX, FISH, PWSH, CMD]) {
        it(`leaves safe values as-is (${shellFamily(shell)})`, () => {
            for (const value of plain) {
                expect(quoteForShell(value, shell)).toBe(value);
            }
        });
    }

    it('a Windows path stays bare on PowerShell and cmd but is quoted where backslash is active', () => {
        expect(quoteForShell('C:\\Users\\me\\app', PWSH)).toBe('C:\\Users\\me\\app');
        expect(quoteForShell('C:\\Users\\me\\app', CMD)).toBe('C:\\Users\\me\\app');
        expect(quoteForShell('C:\\Users\\me\\app', POSIX)).toBe("'C:\\Users\\me\\app'");
    });
});

describe('quoteForShell — values needing quoting become one literal word', () => {
    const tricky = [
        'app $(touch x)',
        'app`touch x`',
        'a${IFS}b',
        'x & y',
        'x | y',
        'x; y',
        "O'Brien app",
        'a "b" c',
        'Program Files (x86)',
    ];

    it('POSIX single-quotes and escapes embedded single quotes', () => {
        expect(quoteForShell('app $(touch x)', POSIX)).toBe("'app $(touch x)'");
        expect(quoteForShell("O'Brien", POSIX)).toBe("'O'\\''Brien'");
        for (const v of tricky) {
            const q = quoteForShell(v, POSIX);
            expect(q.startsWith("'")).toBe(true);
            expect(q.endsWith("'")).toBe(true);
        }
    });

    it('PowerShell single-quotes and doubles embedded single quotes', () => {
        expect(quoteForShell('app $(touch x)', PWSH)).toBe("'app $(touch x)'");
        expect(quoteForShell("O'Brien", PWSH)).toBe("'O''Brien'");
    });

    it('PowerShell quotes a leading @ and doubles typographic single quotes too', () => {
        expect(quoteForShell('@name', PWSH)).toBe("'@name'");
        expect(quoteForShell('x\u2019y', PWSH)).toBe("'x\u2019\u2019y'");
        expect(quoteForShell('C:\\Users\\O\u2019Brien\\My App', PWSH)).toBe("'C:\\Users\\O\u2019\u2019Brien\\My App'");
    });

    it('fish backslash-escapes \\ and \' inside single quotes', () => {
        expect(quoteForShell('a\\b', FISH)).toBe("'a\\\\b'");
        expect(quoteForShell("O'Brien", FISH)).toBe("'O\\'Brien'");
    });

    it('cmd double-quotes (no command substitution to neutralise) and doubles embedded quotes', () => {
        expect(quoteForShell('x & y', CMD)).toBe('"x & y"');
        expect(quoteForShell('a "b" c', CMD)).toBe('"a ""b"" c"');
    });
});

// Real round-trip: the quoted value, handed to an actual POSIX shell, must come back as the exact
// input and run nothing. POSIX shells are present on the Linux/macOS test runners; skip elsewhere.
const posixShell = process.platform === 'win32' ? undefined : (fs.existsSync('/bin/bash') ? 'bash' : fs.existsSync('/bin/sh') ? 'sh' : undefined);
(posixShell ? describe : describe.skip)('quoteForShell — real POSIX shell treats it literally', () => {
    let dir: string;
    beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shq-')); });
    afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

    const cases = ['plain', 'with space', 'sub $(touch pwned)', 'tick `touch pwned`', 'ifs${IFS}x', 'semi; touch pwned', "quote'd", 'back\\slash'];

    for (const value of cases) {
        it(`passes ${JSON.stringify(value)} through ${posixShell} unchanged and runs nothing`, () => {
            const marker = path.join(dir, 'pwned');
            fs.rmSync(marker, { force: true });
            const quoted = quoteForShell(`${dir}/${value}`, `/bin/${posixShell}`);
            const out = execFileSync(posixShell!, ['-c', `printf %s ${quoted}`], { cwd: dir, encoding: 'utf8' });
            expect(out).toBe(`${dir}/${value}`);
            expect(fs.existsSync(marker)).toBe(false);
        });
    }
});
