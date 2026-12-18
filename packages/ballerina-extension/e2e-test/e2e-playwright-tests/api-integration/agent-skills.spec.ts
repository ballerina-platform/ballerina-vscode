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
import type { Frame } from '@playwright/test';
import fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { BI_INTEGRATOR_LABEL, initTest, logStep, newProjectPath, page, runPaletteCommand, toggleNotifications } from '../utils/helpers';
import { webview } from './AgentToolApprovalUtils';

// supportAgent has `skills = []`; faqAgent takes its skills from a variable; PolicyAgent is an agent class of the project
// with one packaged skill, and /policy calls an instance of it. inbox/ holds skills outside resources/: a valid one, a
// broken one, one named like a skill the agent gets, and a folder that isn't a skill. The project takes ballerina/ai 1.19.0, the first version with skills in the designer,
// from the local repository.
const PROJECT_TEMPLATE = path.join(__dirname, '..', 'data', 'agent_skills_project');
const LOCAL_AI_1190 = path.join(os.homedir(), '.ballerina', 'repositories', 'local', 'bala', 'ballerina', 'ai', '1.19.0');
const SKILLS_DIR = 'resources/skills_e2e/supportAgent/skills';

const agentsSource = (): string => fs.readFileSync(path.join(newProjectPath, 'agents.bal'), 'utf8');

async function designer(): Promise<Frame> {
    await page.page.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
    return webview();
}

/**
 * Clicks the agent's + Skill, which opens the Import Skills panel, then Browse, which opens the folder dialog. The test
 * VS Code uses the simple file dialog, a quick input: the folder is typed into it and accepted, as a user would pick it.
 */
async function importFrom(folder: string): Promise<Frame> {
    const frame = await designer();
    await frame.locator('[data-testid="agent-add-skill"]').first().click({ force: true });
    const browse = frame.locator('[data-testid="directory-selector-btn"]');
    await browse.waitFor({ timeout: 60000 });
    // The dialog opens only on Browse, not with the panel.
    await expect(page.page.locator('.quick-input-widget input.input')).toBeHidden();
    await browse.click({ force: true });
    const dialog = page.page.locator('.quick-input-widget');
    const input = dialog.locator('input.input');
    await input.waitFor({ state: 'visible', timeout: 60000 });
    await expect(dialog).toContainText('Select a skill folder, or a folder of skills, to import');
    await input.fill(folder);
    await expect(async () => {
        if (await input.isVisible()) {
            await input.press('Enter');
        }
        await expect(input).toBeHidden({ timeout: 2000 });
    }).toPass({ timeout: 30000 });
    return frame;
}

async function waitForSkillRow(name: string): Promise<void> {
    await (await designer()).locator(`[data-testid="agent-skill-${name}"]`).waitFor({ timeout: 120000 });
}

async function removeSkill(name: string): Promise<void> {
    const frame = await designer();
    const row = frame.locator(`[data-testid="agent-skill-${name}"]`);
    await row.hover({ force: true });
    await frame.getByRole('button', { name: `Actions for skill ${name}` }).click({ force: true });
    await frame.locator('#menu-item-remove').click({ timeout: 10000 });
    await row.waitFor({ state: 'detached', timeout: 120000 });
}

/**
 * Turns Do Not Disturb off and waits until the status bar says so. initTest turns it on, and it hides the notification
 * Remove shows. The palette command that toggles it can be lost while the window is busy, so the state is checked
 * and the toggle tried again; a test that expects no notification relies on this too.
 */
async function showNotifications() {
    const status = page.page.locator('#status\\.notifications');
    await expect(async () => {
        if ((await status.getAttribute('aria-label')) === 'Do Not Disturb') {
            await toggleNotifications(false);
        }
        expect(await status.getAttribute('aria-label')).not.toBe('Do Not Disturb');
    }).toPass({ timeout: 30000, intervals: [500, 1000, 2000] });
}

const removedText = (skill: string) => `Removed ${skill} from supportAgent`;

/**
 * The notification Remove shows, as a toast or in the notification center. VS Code hides an information toast after a
 * while even with buttons, and Remove waits for the canvas to redraw, which can take longer than that.
 */
async function removedNotification(skill: string) {
    const item = page.page.locator('.notification-list-item').filter({ hasText: removedText(skill) });
    try {
        await item.first().waitFor({ timeout: 5000 });
    } catch {
        await runPaletteCommand(page.page, 'Notifications: Show Notifications');
        await item.first().waitFor({ timeout: 30000 });
    }
    return item.first();
}

/** Closes the notification center if a test opened it. */
async function hideNotificationCenter() {
    if (await page.page.locator('.notifications-center.visible').count() > 0) {
        await runPaletteCommand(page.page, 'Notifications: Hide Notifications');
    }
}

export default function createTests() {
    test.describe.serial('Agent Skills Tests', {}, async () => {
        // Until ai 1.19.0 is published, it has to be built and pushed to the local repository
        // (bal push --repository local) for the designer to offer skills.
        test.skip(!fs.existsSync(LOCAL_AI_1190), `ballerina/ai 1.19.0 is not in the local repository (${LOCAL_AI_1190})`);
        initTest(true, true, undefined, undefined, PROJECT_TEMPLATE);

        test('Open an agent that can have skills', async () => {
            await showNotifications();
            logStep('Opening supportAgent from the AI Agent Service');
            const frame = await webview();
            await frame.getByText('AI Agent Service', { exact: false }).first().click({ force: true, timeout: 120000 });
            const resource = frame.locator('[data-testid="service-agent-view-resource"]').first();
            await resource.waitFor({ state: 'visible', timeout: 240000 });
            await resource.click({ force: true });
            await frame.locator('[data-testid="open-agent-button"]').first().click({ force: true, timeout: 240000 });
            await frame.locator('[data-testid="agent-node"]').first().waitFor({ timeout: 120000 });
            logStep('Checking Add Skill is offered for ai 1.19.0');
            await frame.locator('[data-testid="agent-add-skill"]').first().waitFor({ timeout: 120000 });
        });

        test('Import a skill', async () => {
            logStep('Importing inbox/tone, a skill folder outside resources/');
            const frame = await importFrom(path.join(newProjectPath, 'inbox', 'tone'));
            await frame.locator('[data-testid="skill-folder-tone"]').waitFor({ timeout: 60000 });
            await expect(frame.locator('[data-testid="import-skill"]')).toHaveText('Import Skill');
            await frame.locator('[data-testid="import-skill"]').click();
            await waitForSkillRow('tone');

            logStep('Verifying the copy, the source folder and the entry');
            const copied = path.join(newProjectPath, SKILLS_DIR, 'tone');
            expect(fs.existsSync(path.join(copied, 'SKILL.md'))).toBe(true);
            expect(fs.existsSync(path.join(copied, 'references', 'style.md'))).toBe(true);
            expect(fs.existsSync(path.join(newProjectPath, 'inbox', 'tone', 'SKILL.md'))).toBe(true);
            expect(agentsSource()).toContain('{resourcePath: "skills_e2e/supportAgent/skills/tone"}');
        });

        test('Import some of the skills in a folder of skills', async () => {
            logStep('Picking resources/skills_e2e/shared, which holds faq and escalation');
            const frame = await importFrom(path.join(newProjectPath, 'resources', 'skills_e2e', 'shared'));
            await frame.locator('[data-testid="skill-folder-faq"]').waitFor({ timeout: 60000 });
            const escalation = frame.locator('[data-testid="skill-folder-escalation"]');
            await escalation.waitFor({ timeout: 60000 });
            // Every skill that can be imported starts ticked: untick escalation to import faq only.
            await expect(frame.locator('[data-testid="import-skill"]')).toHaveText('Import 2 Skills');
            await escalation.getByRole('checkbox').click();
            await frame.locator('[data-testid="import-skill"]').click();
            await waitForSkillRow('faq');

            logStep('Verifying faq was copied to the agent\'s skills folder, and escalation was not');
            expect(fs.existsSync(path.join(newProjectPath, SKILLS_DIR, 'faq', 'SKILL.md'))).toBe(true);
            expect(fs.existsSync(path.join(newProjectPath, SKILLS_DIR, 'escalation'))).toBe(false);
            const source = agentsSource();
            expect(source).toContain('{resourcePath: "skills_e2e/supportAgent/skills/faq"}');
            expect(source).not.toContain('escalation');
        });

        test('Import lists what the agent cannot load, and imports the rest', async () => {
            logStep('Picking inbox/, which holds a broken skill, a skill named like tone, and a folder that is not a skill');
            const frame = await importFrom(path.join(newProjectPath, 'inbox'));
            await frame.locator('[data-testid="skill-folder-checklist"]').waitFor({ timeout: 60000 });
            const broken = frame.locator('[data-testid="skill-folder-broken"]');
            await expect(broken).toContainText("The skill has no 'description'");
            await expect(broken.getByRole('checkbox')).toBeDisabled();
            const tone = frame.locator('[data-testid="skill-folder-tone"]');
            await expect(tone).toContainText('A skill named tone is already added; the agent would skip this one');
            await expect(tone.getByRole('checkbox')).toBeDisabled();
            await expect(frame.locator('[data-testid="skill-folder-notes"]')).toHaveCount(0);

            logStep('Importing checklist, the one skill that can be imported');
            await expect(frame.locator('[data-testid="import-skill"]')).toHaveText('Import Skill');
            await frame.locator('[data-testid="import-skill"]').click();
            await waitForSkillRow('checklist');
            const source = agentsSource();
            expect(source).toContain('{resourcePath: "skills_e2e/supportAgent/skills/checklist"}');
            expect(source).not.toContain('inbox/');
            expect(fs.existsSync(path.join(newProjectPath, SKILLS_DIR, 'broken'))).toBe(false);
            expect(fs.readFileSync(path.join(newProjectPath, SKILLS_DIR, 'tone', 'SKILL.md'), 'utf8'))
                .toContain('Keeps replies friendly and short.');
        });

        test('Remove keeps the skill folder', async () => {
            await showNotifications();
            logStep('Removing faq');
            await removeSkill('faq');

            logStep('Checking the notification about the folder still in resources/');
            const toast = await removedNotification('faq');
            await toast.getByRole('button', { name: 'Move to Trash' }).waitFor({ timeout: 10000 });
            await toast.getByRole('button', { name: 'Show in Explorer' }).waitFor({ timeout: 10000 });
            await toast.hover();
            await toast.getByRole('button', { name: /Clear Notification/ }).click();
            await expect(page.page.locator('.notification-list-item').filter({ hasText: removedText('faq') })).toHaveCount(0);
            await hideNotificationCenter();

            logStep('Verifying the entry is gone and the folder kept');
            expect(agentsSource()).not.toContain('supportAgent/skills/faq');
            expect(fs.existsSync(path.join(newProjectPath, SKILLS_DIR, 'faq', 'SKILL.md'))).toBe(true);
        });

        test('Remove and move the folder to the trash', async () => {
            await showNotifications();
            logStep('Removing checklist');
            await removeSkill('checklist');

            logStep('Moving its folder to the trash from the notification');
            const toast = await removedNotification('checklist');
            // This moves the test project's folder to the system trash of the machine running the test.
            await toast.getByRole('button', { name: 'Move to Trash' }).click();
            await hideNotificationCenter();
            const folder = path.join(newProjectPath, SKILLS_DIR, 'checklist');
            await expect.poll(() => fs.existsSync(folder), { timeout: 30000 }).toBe(false);

            logStep('Verifying only checklist was removed');
            const source = agentsSource();
            expect(source).not.toContain('supportAgent/skills/checklist');
            expect(fs.existsSync(path.join(newProjectPath, 'inbox', 'checklist', 'SKILL.md'))).toBe(true);
            expect(source).toContain('{resourcePath: "skills_e2e/supportAgent/skills/tone"}');
        });

        test('Skills set from a variable are read-only', async () => {
            logStep('Opening faqAgent, whose skills are the faqSkills variable');
            const frame = await designer();
            await frame.locator('[data-testid="home-button"]').click();
            await frame.getByText('Add Artifact').first().waitFor({ timeout: 60000 });
            await frame.getByText('/policy', { exact: false }).first().click({ force: true });
            await frame.locator('[data-testid="service-agent-view-resource"]').filter({ hasText: 'faq' }).first()
                .click({ force: true, timeout: 60000 });
            await frame.locator('[data-testid="agent-call-node"]').first().waitFor({ timeout: 120000 });
            await frame.locator('[data-testid="open-agent-button"]').first().click({ force: true });
            await frame.locator('[data-testid="agent-node"]').first().waitFor({ timeout: 120000 });

            logStep('Checking the variable shows as one row left to the code');
            const row = frame.locator('[data-testid="agent-skill-faqSkills"]');
            await row.waitFor({ timeout: 120000 });
            expect(await row.locator('title').textContent()).toBe('Set in code: faqSkills');
            await expect(frame.getByRole('button', { name: /Actions for skill/ })).toHaveCount(0);
            await expect(frame.locator('[data-testid="agent-add-skill"]')).toHaveCount(0);
        });

        test('An instance of an agent class shows its skills read-only', async () => {
            logStep('Opening the PolicyAgent instance that /policy calls');
            const frame = await designer();
            await frame.locator('[data-testid="home-button"]').click();
            await frame.getByText('Add Artifact').first().waitFor({ timeout: 60000 });
            await frame.getByText('/policy', { exact: false }).first().click({ force: true });
            await frame.locator('[data-testid="service-agent-view-resource"]').filter({ hasText: 'ask' }).first()
                .click({ force: true, timeout: 60000 });
            await frame.locator('[data-testid="agent-call-node"]').first().waitFor({ timeout: 120000 });
            await frame.locator('[data-testid="open-agent-button"]').first().click({ force: true });
            await frame.locator('[data-testid="typed-agent-node"]').waitFor({ timeout: 120000 });

            logStep('Checking refunds is shown read-only');
            const refunds = frame.locator('[data-testid="agent-skill-refunds"]');
            await refunds.waitFor({ timeout: 120000 });
            expect(await refunds.locator('title').textContent()).toContain('packaged with the agent and cannot be edited');
            await expect(frame.getByRole('button', { name: /Actions for skill/ })).toHaveCount(0);
            await expect(frame.locator('[data-testid="agent-add-skill"]')).toHaveCount(0);
        });
    });
}
