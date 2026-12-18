{
  const { project } = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  const frame = await getBIWebview();
  const row = frame.locator('[data-testid="agent-skill-greeting"]');
  await row.hover({ force: true });
  await frame.getByRole('button', { name: 'Actions for skill greeting' }).click({ force: true });
  await frame.locator('#menu-item-remove').click({ timeout: 10000 });
  await row.waitFor({ state: 'detached', timeout: 120000 });

  const toast = window.locator('.notification-toast').filter({ hasText: 'Removed greeting from supportAgent' });
  await toast.waitFor({ timeout: 60000 });
  await toast.getByRole('button', { name: 'Move to Trash' }).click();
  const folder = path.join(project, 'resources/skills_e2e/supportAgent/skills/greeting');
  const deadline = Date.now() + 30000;
  while (fs.existsSync(folder) && Date.now() < deadline) {
    await window.waitForTimeout(500);
  }
  if (fs.existsSync(folder)) {
    throw new Error('Move to Trash left the greeting folder in resources/');
  }
  const agents = fs.readFileSync(path.join(project, 'agents.bal'), 'utf8');
  if (agents.includes('supportAgent/skills/greeting')) {
    throw new Error(`greeting is still in agents.bal:\n${agents}`);
  }
  if (!agents.includes('{resourcePath: "skills_e2e/supportAgent/skills/tone"}')) {
    throw new Error(`Removing greeting also changed tone:\n${agents}`);
  }
  console.log('removed greeting and moved its folder to the trash; tone untouched');
}
