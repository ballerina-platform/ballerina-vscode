{
  const { project } = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  const frame = await getBIWebview();
  const row = frame.locator('[data-testid="agent-skill-faq"]');
  await row.hover({ force: true });
  await frame.getByRole('button', { name: 'Actions for skill faq' }).click({ force: true });
  await frame.locator('#menu-item-remove').click({ timeout: 10000 });
  await row.waitFor({ state: 'detached', timeout: 120000 });

  // Its folder in resources/ is deleted, and the message says so.
  const toast = window.locator('.notification-toast').filter({ hasText: 'Removed faq from supportAgent' });
  await toast.waitFor({ timeout: 60000 });
  if (!(await toast.textContent())?.includes('deleted resources/skills_e2e/supportAgent/skills/faq')) {
    throw new Error(`Unexpected message: ${await toast.textContent()}`);
  }
  const agents = fs.readFileSync(path.join(project, 'agents.bal'), 'utf8');
  if (agents.includes('supportAgent/skills/faq')) {
    throw new Error(`faq is still in agents.bal:\n${agents}`);
  }
  const deadline = Date.now() + 30000;
  while (fs.existsSync(path.join(project, 'resources/skills_e2e/supportAgent/skills/faq')) && Date.now() < deadline) {
    await window.waitForTimeout(500);
  }
  if (fs.existsSync(path.join(project, 'resources/skills_e2e/supportAgent/skills/faq'))) {
    throw new Error('Remove left the faq folder in resources/');
  }
  if (!fs.existsSync(path.join(project, 'resources/skills_e2e/shared/faq/SKILL.md'))) {
    throw new Error('Remove deleted the shared folder faq was imported from');
  }
  console.log('removed faq: entry gone, its copy deleted, the shared source kept');
}
