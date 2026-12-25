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

import { Page } from '@playwright/test';
import * as os from 'os';

/**
 * Runs a command from the command palette. Unlike ExtendedPage.executePaletteCommand, which types without
 * waiting, it types only once the palette is open and presses Enter only once the command's row is listed:
 * keys sent before the palette opens are lost, and the palette then stays open and empty.
 * A webview frame that is still loading can hold the focus and drop the shortcut; the palette then never opens.
 * If it does not open within 3 seconds, it moves the focus out of the webview and presses the shortcut again.
 */
export async function runPaletteCommand(page: Page, command: string): Promise<void> {
    const shortcut = os.platform() === 'darwin' ? 'Meta+Shift+P' : 'Control+Shift+P';
    const input = page.locator('.quick-input-widget input').first();
    await page.keyboard.press(shortcut);
    const opened = await input.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false);
    if (!opened) {
        console.log(`Command palette did not open within 3s for "${command}", `
            + 'blurring the focused element and pressing the shortcut again');
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press(shortcut);
        await input.waitFor({ state: 'visible', timeout: 10000 });
    }
    await input.fill(`>${command}`);
    await page.locator('.quick-input-widget .monaco-list-row', { hasText: command }).first()
        .waitFor({ state: 'visible', timeout: 10000 });
    await page.keyboard.press('Enter');
}
