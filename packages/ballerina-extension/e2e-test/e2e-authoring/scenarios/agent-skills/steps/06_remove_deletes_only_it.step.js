{
  const { project } = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  const frame = await getBIWebview();
  const row = frame.locator('[data-testid="agent-skill-checklist"]');
  await row.hover({ force: true });
  await frame.getByRole('button', { name: 'Actions for skill checklist' }).click({ force: true });
  await frame.locator('#menu-item-remove').click({ timeout: 10000 });
  await row.waitFor({ state: 'detached', timeout: 120000 });

  const folder = path.join(project, 'resources/skills_e2e/supportAgent/skills/checklist');
  const deadline = Date.now() + 30000;
  while (fs.existsSync(folder) && Date.now() < deadline) {
    await window.waitForTimeout(500);
  }
  if (fs.existsSync(folder)) {
    throw new Error('Remove left the checklist folder in resources/');
  }
  const agents = fs.readFileSync(path.join(project, 'agents.bal'), 'utf8');
  if (agents.includes('supportAgent/skills/checklist')) {
    throw new Error(`checklist is still in agents.bal:\n${agents}`);
  }
  if (!agents.includes('{resourcePath: "skills_e2e/supportAgent/skills/tone"}')) {
    throw new Error(`Removing checklist also changed tone:\n${agents}`);
  }
  if (!fs.existsSync(path.join(project, 'inbox/checklist/SKILL.md'))) {
    throw new Error('Remove deleted the source folder in inbox/');
  }
  console.log('removed checklist and deleted its copy; tone and the source untouched');
}
