/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com).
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

// Sums the USER and GDI objects (GetGuiResources) of every process the runner can open, and names the
// five process names holding the most USER objects. Windows legs have failed to start new processes
// with 0xC0000142, and growth in these counts across a leg would point to the desktop heap.
const GUI_RESOURCES_QUERY = [
    '$t = Add-Type -Namespace E2E -Name Gui -PassThru -MemberDefinition \'[DllImport("user32.dll")] public static extern uint GetGuiResources(IntPtr hProcess, uint uiFlags);\'',
    '$all = Get-Process',
    '$rows = foreach ($p in $all) { try { $h = $p.Handle } catch { continue }; if (-not $h) { continue }; [pscustomobject]@{ Name = $p.ProcessName; User = $t::GetGuiResources($h, 1); Gdi = $t::GetGuiResources($h, 0) } }',
    '$top = $rows | Group-Object Name | ForEach-Object { [pscustomobject]@{ Name = $_.Name; Count = $_.Count; User = ($_.Group | Measure-Object User -Sum).Sum } } | Sort-Object User -Descending | Select-Object -First 5',
    '"processes={0} opened={1} user={2} gdi={3} top={4}" -f $all.Count, @($rows).Count, ($rows | Measure-Object User -Sum).Sum, ($rows | Measure-Object Gdi -Sum).Sum, (($top | ForEach-Object { "$($_.Name)x$($_.Count):$($_.User)" }) -join \',\')',
].join('; ');

export function logWindowsGuiResources(label: string): void {
    if (process.platform !== 'win32') {
        return;
    }
    try {
        const line = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', GUI_RESOURCES_QUERY],
            { encoding: 'utf8', timeout: 30000 }).trim();
        console.log(`[gui-resources] ${label}: ${line}`);
    } catch (err) {
        const details = err as { status?: number | null; message?: string };
        console.log(`[gui-resources] ${label}: query failed (exit ${details.status ?? 'none'}): ${details.message ?? err}`);
    }
}
