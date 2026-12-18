{
  const { project } = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  const frame = await getBIWebview();
  const row = frame.locator('[data-testid="agent-skill-faq"]');
  await row.hover({ force: true });
  await frame.getByRole('button', { name: 'Actions for skill faq' }).click({ force: true });
  await frame.locator('#menu-item-remove').click({ timeout: 10000 });
  await row.waitFor({ state: 'detached', timeout: 120000 });

  // The folder is still under resources/, so it is still packaged: a notification says so.
  const toast = window.locator('.notification-toast').filter({ hasText: 'Removed faq from supportAgent' });
  await toast.waitFor({ timeout: 60000 });
  await toast.getByRole('button', { name: 'Move to Trash' }).waitFor({ timeout: 10000 });
  await toast.getByRole('button', { name: 'Show in Explorer' }).waitFor({ timeout: 10000 });
  await toast.hover();
  await toast.getByRole('button', { name: /Clear Notification/ }).click();
  await toast.waitFor({ state: 'detached', timeout: 10000 });

  const agents = fs.readFileSync(path.join(project, 'agents.bal'), 'utf8');
  if (agents.includes('skills_e2e/shared/faq')) {
    throw new Error(`faq is still in agents.bal:\n${agents}`);
  }
  if (!fs.existsSync(path.join(project, 'resources/skills_e2e/shared/faq/SKILL.md'))) {
    throw new Error('Remove deleted the faq folder');
  }
  console.log('removed faq: entry gone, folder kept, notification offered Move to Trash');
}
