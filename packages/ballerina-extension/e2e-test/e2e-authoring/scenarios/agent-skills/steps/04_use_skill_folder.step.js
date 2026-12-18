{
  const { project } = JSON.parse(fs.readFileSync(path.join(sessionDir, 'state.json'), 'utf8'));
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  const frame = await getBIWebview();
  await frame.locator('[data-testid="agent-add-skill"]').first().click({ force: true });
  await frame.locator('[data-testid="add-skill-folder"]').click({ timeout: 60000 });
  await frame.getByRole('textbox', { name: /^Folder/ }).fill(path.join(project, 'resources', 'skills_e2e', 'shared'));
  const faq = frame.locator('[data-testid="skill-folder-faq"]');
  await faq.waitFor({ timeout: 60000 });
  const escalation = frame.locator('[data-testid="skill-folder-escalation"]');
  await escalation.waitFor({ timeout: 60000 });
  // Every skill that can be added starts selected: untick escalation to add faq only.
  await escalation.getByRole('checkbox').click();
  await frame.locator('[data-testid="use-skill-folder"]').click();
  await window.getByRole('tab', { name: BI_INTEGRATOR_LABEL }).first().click();
  await (await getBIWebview()).locator('[data-testid="agent-skill-faq"]').waitFor({ timeout: 120000 });

  const agents = fs.readFileSync(path.join(project, 'agents.bal'), 'utf8');
  if (!agents.includes('{resourcePath: "skills_e2e/shared/faq"}')) {
    throw new Error(`No faq entry in agents.bal:\n${agents}`);
  }
  if (agents.includes('escalation')) {
    throw new Error(`escalation was added though it was not selected:\n${agents}`);
  }
  console.log('used faq from the shared folder; escalation left out');
}
